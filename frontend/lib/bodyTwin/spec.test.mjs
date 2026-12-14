import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IN, MIN_EASE_IN, baseLayer, bodySpec, compareSizes, ellipseFromGirth, ellipsePerimeter, garmentSpec
} from './spec.ts';

const near = (actual, expected, tol, what) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} is not within ${tol} of ${expected}`);
const perimeter = s => ellipsePerimeter(s.rx, s.rz);
const at = (sections, y) => sections.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
const ORDER = ['ankle', 'knee', 'crotch', 'hip', 'waist', 'chest', 'shoulder', 'neck', 'chin', 'crown'];

function assertOrdered(levels) {
  for (let i = 1; i < ORDER.length; i++) {
    const [lo, hi] = [levels[ORDER[i - 1]], levels[ORDER[i]]];
    if (ORDER[i] === 'neck') assert.ok(lo <= hi, `shoulder ${lo} should be at or below neck ${hi}`);
    else assert.ok(lo < hi, `${ORDER[i - 1]} ${lo} should be below ${ORDER[i]} ${hi}`);
  }
}

function assertFinite(value, path = 'spec') {
  if (typeof value === 'number') return assert.ok(Number.isFinite(value), `${path} is ${value}`);
  if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) assertFinite(v, `${path}.${k}`);
}

const tee = (chest, length, verdict = 'regular', ease = chest - 40) => ({
  family: 'tee', size: 'M', length, sleeve: 8, chest, waist: chest - 2,
  areas: [
    { area: 'Chest', garment: chest, ease, verdict },
    { area: 'Waist', garment: chest - 2, ease: chest - 2 - 32, verdict: 'regular' },
    { area: 'Shoulders', garment: 18.5, ease: 0.5, verdict: 'regular' }
  ]
});

test('ellipse round trip', () => {
  for (const r of [0.72, 0.78, 0.8]) {
    const { rx, rz } = ellipseFromGirth(1, r);
    near(ellipsePerimeter(rx, rz), 1, 0.01, `ratio ${r}`);
    near(rz / rx, r, 1e-9, 'depth/width');
  }
});

test('girths match the profile', () => {
  const b = bodySpec({ heightCm: 178, chestIn: 40, waistIn: 32, hipIn: 38 });
  near(perimeter(at(b.torso, b.levels.chest)), 40 * IN, 0.01 * 40 * IN, 'chest');
  near(perimeter(at(b.torso, b.levels.waist)), 32 * IN, 0.01 * 32 * IN, 'waist');
  near(perimeter(at(b.torso, b.levels.hip)), 38 * IN, 0.01 * 38 * IN, 'hip');
});

test('levels are ordered and the crown is the height', () => {
  const b = bodySpec({ heightCm: 178 });
  assertOrdered(b.levels);
  near(b.levels.crown, 1.78, 0.01, 'crown');
});

test('taller is taller', () => {
  assert.ok(bodySpec({ heightCm: 190 }).stature > bodySpec({ heightCm: 160 }).stature);
});

test('bad values fall back', () => {
  for (const m of [{ heightCm: 150, chestIn: 52, waistIn: 46, hipIn: 50, sleeveIn: 0, inseamIn: -3 }, {}]) {
    const b = bodySpec(m);
    assertFinite(b);
    assertOrdered(b.levels);
    assertFinite(garmentSpec(tee(44.5, 28), b));
  }
});

test('tight chest hugs and shows red', () => {
  const b = bodySpec({ chestIn: 40 });
  const g = garmentSpec(tee(38, 28, 'tight', -2), b);
  const s = at(g.torso, b.levels.chest);
  near(perimeter(s), (40 + MIN_EASE_IN) * IN, 0.01 * 40 * IN, 'tight chest');
  assert.equal(s.verdict, 'tight');
});

test('size up is bigger and longer', () => {
  const b = bodySpec({});
  const m = garmentSpec(tee(44.5, 28), b);
  const l = garmentSpec(tee(48, 29), b);
  assert.ok(perimeter(at(l.torso, b.levels.chest)) > perimeter(at(m.torso, b.levels.chest)));
  assert.ok(l.hemY < m.hemY);
});

test('hem and sleeve follow the chart', () => {
  const b = bodySpec({});
  const fit = tee(44.5, 28);
  const g = garmentSpec(fit, b);
  near(g.hemY, b.levels.shoulder - 28 * IN, 0.01, 'hem');
  for (const sleeve of g.sleeves) {
    let len = 0;
    for (let i = 1; i < sleeve.length; i++) {
      len += Math.hypot(sleeve[i].x - sleeve[i - 1].x, sleeve[i].y - sleeve[i - 1].y, sleeve[i].z - sleeve[i - 1].z);
    }
    near(len, 8 * IN, 0.01, 'sleeve length');
  }
  assert.deepEqual(g.anchors.map(a => a.area).sort(), fit.areas.map(a => a.area).sort());
});

test('trousers', () => {
  const b = bodySpec({});
  const g = garmentSpec({
    family: 'trousers', size: '32', length: 32, sleeve: 0, chest: 0, waist: 33,
    areas: [
      { area: 'Waist', garment: 33, ease: 1, verdict: 'regular' },
      { area: 'Hips', garment: 40, ease: 2, verdict: 'close' }
    ]
  }, b);
  assert.equal(g.kind, 'bottom');
  near(perimeter(at(g.torso, b.levels.waist)), 33 * IN, 0.01 * 33 * IN, 'waistband');
  near(g.hemY, Math.max(0.02, b.levels.crotch - 32 * IN), 0.01, 'trouser hem');
  assert.equal(g.sleeves, null);
  assert.equal(g.legs.length, 2);
});

test('base layers cover the body', () => {
  const b = bodySpec({});
  const tee = baseLayer('top', b);
  const trousers = baseLayer('bottom', b);
  assert.equal(tee.kind, 'top');
  assert.equal(trousers.kind, 'bottom');
  assert.ok(tee.torso.every(s => s.area === 'base' && s.verdict === 'regular'));
  assert.ok(perimeter(at(tee.torso, b.levels.chest)) > perimeter(at(b.torso, b.levels.chest)));
});

test('compare sizes', () => {
  assert.deepEqual(compareSizes(['S', 'M', 'L', 'Custom Bespoke', 'One size'], 'M'), ['S', 'L']);
});

test('the neck reaches into the head', () => {
  for (const m of [{}, { heightCm: 150, neckIn: 20 }, { heightCm: 200, neckIn: 13 }]) {
    const b = bodySpec(m);
    const top = b.neck[b.neck.length - 1];
    const { cy, rx, ry } = b.head;
    assert.ok(top.y > cy - ry, `neck top ${top.y} is below the head's bottom ${cy - ry}`);
    const halfWidth = rx * Math.sqrt(1 - ((top.y - cy) / ry) ** 2);
    assert.ok(top.rx < halfWidth, `neck (${top.rx}) pokes out of the head (${halfWidth}) at ${top.y}`);
  }
});

test('valid measurements outside the usual range are kept', () => {
  near(bodySpec({ heightCm: 225 }).stature, 2.25, 1e-9, 'tall stature');
  const b = bodySpec({ chestIn: 25.5 });
  near(perimeter(at(b.torso, b.levels.chest)), 25.5 * IN, 0.01 * 25.5 * IN, 'small chest');
});

test('impossible measurements are clamped, not swapped for defaults', () => {
  near(bodySpec({ heightCm: 260 }).stature, 2.3, 1e-9, 'clamped stature');
  const b = bodySpec({ chestIn: 80 });
  near(perimeter(at(b.torso, b.levels.chest)), 65 * IN, 0.01 * 65 * IN, 'clamped chest');
});

test('a top clinging at the hips is not called loose there', () => {
  // Pear shape: the tee's waist (39.5″) is narrower than the hips (42″), so the hem hugs the hips.
  const b = bodySpec({ heightCm: 165, chestIn: 36, waistIn: 30, hipIn: 42 });
  const g = garmentSpec({
    family: 'tee', size: 'S', length: 27.5, sleeve: 8, chest: 38, waist: 39.5,
    areas: [
      { area: 'Chest', garment: 38, ease: 2, verdict: 'regular' },
      { area: 'Waist', garment: 39.5, ease: 9.5, verdict: 'loose' }
    ]
  }, b);
  // From the hips down the body is wider than the tee's 39.5″, so the shell sits at body + 0.3″.
  const hugging = g.torso.filter(s => s.y <= b.levels.hip + 1e-9);
  assert.ok(hugging.length > 0, 'the hem reaches below the hips');
  for (const s of hugging) assert.equal(s.clamped, true, `ring at ${s.y} hugs the body but is not marked`);
  assert.notEqual(at(g.torso, b.levels.chest).clamped, true, 'the chest has room and is rated');
});
