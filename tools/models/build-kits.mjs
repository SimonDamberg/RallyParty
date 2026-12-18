#!/usr/bin/env node
// Builds one optimised GLB "kit" per world from CC0 model packs:
//   public/models/kits/<world>.glb
// Each model becomes a top-level node named after it ("TwistedTree_1"); trees
// also get a simplified copy for the distance ("TwistedTree_1@far").
// Textures are resized and re-encoded as WebP; identical ones are shared.
//
// Sources (all CC0 1.0, see public/models/CREDITS.md):
//   KENNEY     a checkout of https://github.com/Hidencod/tge-assets (packs/<kit>/<model>.glb)
//   QUATERNIUS a checkout of https://github.com/tilakpatell/tilakverse-assets (quaternius/…)
//
//   KENNEY=… QUATERNIUS=… node tools/models/build-kits.mjs [world…]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, mergeDocuments, unpartition, flatten, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const KENNEY = process.env.KENNEY || '/home/user/mirrors/Hidencod_tge-assets/packs';
const QUAT = process.env.QUATERNIUS || '/home/user/mirrors/tilakpatell_tilakverse-assets/quaternius';
const NATURE = `${QUAT}/stylized-nature-megakit/glTF`;

const k = (kit, ...names) => names.map((n) => ({ name: n, file: `${KENNEY}/${kit}/${n}.glb` }));
const q = (...names) => names.map((n) => ({ name: n, file: `${NATURE}/${n}.gltf` }));
const far = (list) => list.map((x) => ({ ...x, far: true }));

// prettier-ignore
const KITS = {
  riviera: [
    ...far(q('TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3', 'CommonTree_3', 'CommonTree_5', 'Pine_2', 'Pine_4')),
    ...q('Bush_Common', 'Bush_Common_Flowers', 'Bush_Large', 'Bush_Large_Flowers', 'Flower_3_Group', 'Flower_4_Group',
      'Rock_Big_1', 'Rock_Big_2', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Grass_Wispy_Tall'),
    ...k('nature-kit', 'tree-palmdetailedtall', 'tree-palmtall', 'tree-palmbend'),
    ...k('watercraft-kit', 'boat-sail-a', 'boat-sail-b', 'boat-speed-a', 'boat-speed-c', 'boat-speed-e', 'boat-speed-h', 'boat-fishing-small',
      'boat-tug-b', 'boat-row-small', 'ship-ocean-liner', 'ship-large'),
    ...k('car-kit', 'sedan', 'taxi', 'van', 'suv', 'hatchback-sports', 'sedan-sports', 'suv-luxury'),
    ...k('city-kit-commercial', 'detail-parasol-a', 'detail-parasol-b'),
  ],
  alpine: [
    ...far(q('Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5', 'GiantPine_1', 'TallThick_1', 'Birch_1', 'Birch_3')),
    ...q('Bush_Common', 'Bush_Common_Flowers', 'Flower_3_Group', 'Flower_4_Group', 'Flower_7_Group', 'Rock_Big_1', 'Rock_Big_2',
      'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Rock_Medium_4', 'Grass_Wispy_Tall', 'Grass_Wheat'),
    ...k('holiday-kit', 'tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'lantern', 'bench'),
    ...k('train-kit', 'train-electric-city-a', 'train-electric-city-b', 'train-electric-city-c'),
    ...k('watercraft-kit', 'boat-sail-a', 'boat-sail-b', 'boat-row-small', 'boat-fishing-small'),
    ...k('nature-kit', 'canoe', 'tent-detailedopen', 'tent-smallopen', 'campfire-stones', 'log-stack', 'fence-simple'),
    ...k('car-kit', 'sedan', 'van', 'suv', 'hatchback-sports'),
  ],
  neon: [
    ...k('city-kit-commercial', 'building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g', 'building-h',
      'building-i', 'building-j', 'building-k', 'building-l', 'building-m', 'building-n', 'building-skyscraper-a', 'building-skyscraper-b',
      'building-skyscraper-c', 'building-skyscraper-d', 'building-skyscraper-e', 'low-detail-building-a', 'low-detail-building-b', 'low-detail-building-c',
      'low-detail-building-d', 'low-detail-building-e', 'low-detail-building-f', 'low-detail-building-wide-a', 'low-detail-building-wide-b',
      'detail-parasol-a', 'detail-awning-wide'),
    ...k('city-kit-roads', 'light-curved', 'light-curved-double', 'traffic-light', 'bridge-pillar-wide'),
    ...k('car-kit', 'sedan', 'taxi', 'van', 'suv', 'police', 'sedan-sports', 'hatchback-sports', 'delivery'),
    ...k('watercraft-kit', 'boat-speed-a', 'boat-speed-e', 'ship-ocean-liner', 'boat-house-b'),
    ...q('CommonTree_3', 'Bush_Common'),
  ],
};

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const triCount = (doc) => {
  let t = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) t += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  return t;
};

/** Keep `keep` of the connected pieces (leaf cards) of a primitive, each scaled by `grow` about its centre. */
function thinCards(prim, keep, grow) {
  const idx = prim.getIndices();
  const pos = prim.getAttribute('POSITION');
  if (!idx) return;
  const n = pos.getCount();
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const tri = idx.getArray();
  for (let i = 0; i < tri.length; i += 3) {
    const a = find(tri[i]);
    for (const b of [find(tri[i + 1]), find(tri[i + 2])]) if (a !== b) parent[b] = a;
  }
  let seed = n;
  const rnd = (id) => ((Math.sin(id * 12.9898 + seed) * 43758.5453) % 1 + 1) % 1;
  const kept = [];
  const groups = new Map();
  for (let i = 0; i < tri.length; i += 3) {
    const g = find(tri[i]);
    if (rnd(g) > keep) continue;
    kept.push(tri[i], tri[i + 1], tri[i + 2]);
    if (!groups.has(g)) groups.set(g, new Set());
    for (let j = 0; j < 3; j++) groups.get(g).add(tri[i + j]);
  }
  const v = [0, 0, 0];
  for (const verts of groups.values()) {
    const c = [0, 0, 0];
    for (const i of verts) {
      pos.getElement(i, v);
      c[0] += v[0];
      c[1] += v[1];
      c[2] += v[2];
    }
    c.forEach((_, j) => (c[j] /= verts.size));
    for (const i of verts) {
      pos.getElement(i, v);
      pos.setElement(i, v.map((x, j) => c[j] + (x - c[j]) * grow));
    }
  }
  idx.setArray(new Uint32Array(kept));
}

/** Keep only the `count` largest connected pieces (trunk and main limbs; the twigs hide in the crown anyway). */
function keepLargest(prim, count) {
  const idx = prim.getIndices();
  if (!idx) return;
  const n = prim.getAttribute('POSITION').getCount();
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const tri = idx.getArray();
  for (let i = 0; i < tri.length; i += 3) {
    const a = find(tri[i]);
    for (const b of [find(tri[i + 1]), find(tri[i + 2])]) if (a !== b) parent[b] = a;
  }
  const size = new Map();
  for (let i = 0; i < tri.length; i += 3) size.set(find(tri[i]), (size.get(find(tri[i])) || 0) + 1);
  const big = new Set([...size.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([g]) => g));
  const kept = [];
  for (let i = 0; i < tri.length; i += 3) if (big.has(find(tri[i]))) kept.push(tri[i], tri[i + 1], tri[i + 2]);
  idx.setArray(new Uint32Array(kept));
}

async function loadModel({ name, file, far: makeFar }) {
  const doc = await io.read(file);
  const out = [];
  await doc.transform(flatten(), weld());
  // Tree bark normal maps cost more than they show from above: drop them.
  for (const m of doc.getRoot().listMaterials()) m.setNormalTexture(null);
  out.push({ name, doc });
  if (makeFar) {
    const lo = await io.readBinary(await io.writeBinary(doc));
    await MeshoptSimplifier.ready;
    // Crowns are thousands of separate leaf cards, which edge-collapse can't
    // simplify: keep a share of the cards instead, a little bigger. Bark and
    // other connected meshes go through meshoptimizer.
    for (const mesh of lo.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) {
        if (/lea(f|ves)/i.test(prim.getMaterial()?.getName() || '')) thinCards(prim, 0.35, 1.35);
        else if (/bark/i.test(prim.getMaterial()?.getName() || '')) keepLargest(prim, 14);
      }
    await lo.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.2, error: 0.04, lockBorder: false }));
    out.push({ name: name + '@far', doc: lo });
    if (process.env.VERBOSE) console.log(`  ${name}: ${triCount(doc)} → far ${triCount(lo)} triangles`);
  }
  return out;
}

async function buildKit(world, list) {
  const target = new Document();
  target.createBuffer();
  const scene = target.createScene('kit');
  let tris = 0;
  for (const item of list) {
    if (!fs.existsSync(item.file)) throw new Error('missing ' + item.file);
    for (const { name, doc } of await loadModel(item)) {
      const map = mergeDocuments(target, doc);
      const root = target.createNode(name);
      for (const s of doc.getRoot().listScenes()) {
        const merged = map.get(s);
        for (const child of merged.listChildren()) root.addChild(child);
        merged.dispose();
      }
      scene.addChild(root);
      tris += triCount(doc);
    }
  }
  await target.transform(
    unpartition(),
    dedup(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
    reorder({ encoder: MeshoptEncoder }),
    quantize(),
  );
  target.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = path.join(ROOT, 'public/models/kits', world + '.glb');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await io.write(file, target);
  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  console.log(`${world}: ${list.length} models, ${Math.round(tris / 1000)}k source triangles → ${path.relative(ROOT, file)} (${kb} KB)`);
}

const want = process.argv.slice(2);
for (const [world, list] of Object.entries(KITS)) if (!want.length || want.includes(world)) await buildKit(world, list);
