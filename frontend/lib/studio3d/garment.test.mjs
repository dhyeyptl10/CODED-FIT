import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { COLORS, GARMENTS, firstInk } from '../../components/design-studio/types.ts';
import { CUTS, SEWN, SIZES, chestOf, lengthOf, garmentShape, placeLayer, printCanvas, printWindow } from './garment.ts';

const TYPES = GARMENTS.map(g => g.id);
const PARTS = {
  tshirt: ['back', 'form', 'front', 'sleeves'],
  tank: ['back', 'form', 'front'],
  sweatshirt: ['back', 'form', 'front', 'sleeves'],
  hoodie: ['back', 'form', 'front', 'hood', 'metal', 'pocket', 'sleeves', 'trim'],
  'zip-hoodie': ['back', 'form', 'front', 'hood', 'metal', 'pocket', 'sleeves', 'trim']
};
const others = SEWN.filter(s => s !== 'M');
const models = Object.fromEntries(TYPES.map(type => {
  const url = end => new URL(`../../public/models/blank-${CUTS[type].file}${end}`, import.meta.url);
  const file = fs.readFileSync(url('.glb'));
  const bytes = gzipSync(file).length + fs.statSync(url('-bumps.webp')).size + fs.statSync(url('-shade.webp')).size;
  const jsonLength = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'));
  /** The numbers of one list in the file: positions in metres, places on the cloth pictures, or corner numbers. */
  const numbers = i => {
    const { bufferView, byteOffset = 0, componentType, count, type: shape } = json.accessors[i], start = 28 + jsonLength + (json.bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
    return Array.from({ length: count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[shape] }, (_, k) => (componentType === 5126 ? file.readFloatLE(start + 4 * k) : file.readUInt16LE(start + 2 * k)));
  };
  return [type, { bytes, json, numbers }];
}));

test('each size in a regular fit is exactly that size', () => {
  for (const type of TYPES) for (const size of SIZES) assert.deepEqual(garmentShape(type, size, 'regular'), { weights: Object.fromEntries(others.map(s => [s, s === size ? 1 : 0])), tall: 1 });
});

test('fits change the chest by the size chart, and only oversized is longer', () => {
  const mix = (type, size, fit, of) => { const { weights } = garmentShape(type, size, fit); return Object.entries(weights).reduce((sum, [s, w]) => sum + w * (of(s) - of('M')), of('M')); };
  for (const type of TYPES) for (const size of SIZES) {
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${type} ${size} ${what}: ${a} is not ${b}`);
    const chest = fit => mix(type, size, fit, chestOf), length = fit => garmentShape(type, size, fit).tall * mix(type, size, fit, s => lengthOf(type, s));
    near(chest('slim'), chestOf(size) - 2, 'slim'); near(chest('relaxed'), chestOf(size) + 2, 'relaxed'); near(chest('oversized'), chestOf(size) + 6, 'oversized');
    near(length('slim'), lengthOf(type, size), 'slim length'); near(length('oversized'), lengthOf(type, size) + 1.5, 'oversized length');
  }
});

test('every size and fit lies between two sizes that were sewn: past them the cloth tears', () => {
  for (const type of TYPES) for (const size of SIZES) for (const fit of ['slim', 'regular', 'relaxed', 'oversized']) {
    for (const [sewn, w] of Object.entries(garmentShape(type, size, fit).weights)) assert.ok(w >= 0 && w <= 1, `${type} ${size} ${fit}: ${w.toFixed(2)} of ${sewn}`);
  }
});

test('an unknown size is shown as M', () => assert.deepEqual(garmentShape('hoodie', 'Bespoke', 'regular'), garmentShape('hoodie', 'M', 'regular')));

test('a design lands where the photo shows it', () => {
  const box = { x: 100, y: 200, w: 360, h: 420 };
  assert.deepEqual(placeLayer({ x: 50, y: 50, scale: 50, kind: 'text' }, box), { x: 280, y: 410, size: 0.5 * 0.46 * 360 });
  assert.deepEqual(placeLayer({ x: 20, y: 80, scale: 80, kind: 'image' }, box), { x: 100, y: 620, size: 0.8 * 1.1 * 360 });
});

test('the print canvas covers the piece, with the print area inside it', () => {
  for (const type of TYPES) {
    for (const side of ['front', 'back']) {
      const { width, height, box } = printCanvas(type, side, 1536), w = printWindow(type, side), at = `${type} ${side}`;
      assert.ok(box.x > 0 && box.y > 0 && box.x + box.w < width && box.y + box.h < height, at);
      assert.ok(Math.abs(box.x + box.w / 2 - width / 2) < 1e-6, `${at}: in the middle`);
      assert.ok(Math.abs((box.w / width) * w.w * CUTS[type].cloth.w - CUTS[type].zone[side].width) < 1e-9, `${at}: true to size`);
      assert.ok(w.u >= 0 && w.v >= 0 && w.u + w.w <= 1 && w.v + w.h <= 1, at);
    }
    assert.ok(printWindow(type, 'front').u + printWindow(type, 'front').w <= 0.5 && printWindow(type, 'back').u >= 0.5, type);
  }
});

test('every garment has a 3D file with every sewn size and every part, light enough for a phone', () => {
  for (const type of TYPES) {
    const { json, bytes } = models[type], dressed = json.meshes.filter(m => m.extras?.targetNames);
    assert.ok(dressed.length, type);
    // The website mixes sizes by one list, so cloth and trims must keep the same order.
    for (const mesh of dressed) assert.deepEqual(mesh.extras.targetNames, others, type);
    assert.deepEqual(json.materials.map(m => m.name).sort(), PARTS[type], type);
    assert.ok(bytes < 1_800_000, `${type}: ${bytes} bytes to download`);
  }
});

test('bigger sizes really are longer and have more cloth in the files', () => {
  for (const type of TYPES) {
    const { json, numbers } = models[type], cloth = json.meshes.find(m => m.primitives.some(p => json.materials[p.material].name === 'front'));
    const front = cloth.primitives.find(p => json.materials[p.material].name === 'front');
    const base = numbers(front.attributes.POSITION), corners = numbers(front.indices);
    const measure = size => {
      const move = size === 'M' ? null : numbers(front.targets[others.indexOf(size)].POSITION), p = base.map((v, i) => v + (move ? move[i] : 0));
      let area = 0, low = Infinity;
      for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
      for (let i = 0; i < corners.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => p.slice(corners[i + k] * 3, corners[i + k] * 3 + 3)), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
        area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
      }
      return { area, low };
    };
    const all = SIZES.map(measure);
    for (let i = 1; i < all.length; i++) {
      assert.ok(all[i].low < all[i - 1].low - 0.015, `${type} ${SIZES[i]} is not longer than ${SIZES[i - 1]}`);
      const grown = all[i].area / all[i - 1].area;
      assert.ok(grown > 1.04 && grown < 1.18, `${type} ${SIZES[i]} has ${grown.toFixed(3)} times the cloth of ${SIZES[i - 1]}`);
    }
  }
});

test('no size has slipped off the shoulders', () => {
  for (const type of TYPES) {
    const { json, numbers } = models[type], cloth = json.meshes.find(m => m.primitives.some(p => json.materials[p.material].name === 'front'));
    const front = cloth.primitives.find(p => json.materials[p.material].name === 'front');
    const flat = numbers(front.attributes.TEXCOORD_0), base = numbers(front.attributes.POSITION), middle = printWindow(type, 'front').u + printWindow(type, 'front').w / 2;
    for (const side of [-1, 1]) {
      // The neck point: the highest corner of the flat piece, left and right of the middle.
      let neck = -1;
      for (let i = 0; i < flat.length / 2; i++) if ((flat[2 * i] - middle) * side > 0 && (neck < 0 || flat[2 * i + 1] < flat[2 * neck + 1])) neck = i;
      others.forEach((size, i) => {
        const down = numbers(front.targets[i].POSITION)[3 * neck + 1];
        assert.ok(Math.abs(down) < 0.025, `${type} ${size}: the shoulder is ${(down * 100).toFixed(1)} cm off (${base[3 * neck + 1].toFixed(2)} m in M)`);
      });
    }
  }
});

test('new text shows on every colour we offer', () => {
  const light = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  for (const [name, hex] of COLORS) assert.ok(Math.abs(light(hex) - light(firstInk(hex))) > 0.3, name);
});
